// @vitest-environment jsdom
/**
 * HOME HAS NO TOP-LEFT COHORT ENTRY POINT; BROADCASTED INSPIRATIONS ARRIVE
 * THROUGH THE CENTER CHARACTER (THINKING GLASSES) AND INSPIRATIONS TABS
 * (goal `broadcast-lists`).
 *
 * - Top-left corner on Home is empty (no Together / cohort door).
 * - When the user has unreviewed broadcasted inspirations, `useBroadcastFeed`
 *   surfaces them for the center character (cohort name + inspiration, glasses
 *   on) and clicking opens straight into One-by-one (`/lists/waiting?item=...`).
 * - Solo users (0 cohorts) never call `/api/lists/items`.
 * - `/cohort-console` is admin-only (`requireAdmin` + `auth?.account?.isAdmin`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: `listMyCohorts` and
 * `listCohortMoments` in `lib/api/cohorts`, plus `fetchBroadcastFeed` in
 * `lib/api/lists`. The seats hook, broadcast feed hook, caches, and storage
 * are the real modules.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, useLayoutEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { ApiReaderBroadcastFeed } from '../src/lib/api/lists';

const net = vi.hoisted(() => ({
  cohorts: [] as Array<{ id: string; name: string; timezone: string }>,
  feed: { shared: [], archived: [] } as ApiReaderBroadcastFeed,
  askedCohorts: 0,
  askedFeed: 0,
}));

vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  listMyCohorts: async () => { net.askedCohorts += 1; return net.cohorts; },
  listCohortMoments: async () => [],
}));

vi.mock('../src/lib/api/lists', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/lists')>(),
  fetchBroadcastFeed: async () => { net.askedFeed += 1; return net.feed; },
}));

import { forgetCohortMembership } from '../src/lib/cohort-membership';
import { useCohortSeat } from '../src/lib/use-cohort-seat';
import {
  forgetTogetherLists,
  isBroadcastSetAside,
  setAsideBroadcast,
  useBroadcastFeed,
} from '../src/lib/use-together-door';

const scope = { accountId: 'account-a', profileId: 'profile-a' };

function Probe() {
  const cohort = useCohortSeat(scope);
  const feed = useBroadcastFeed(scope, cohort.seats.length > 0);
  const lead = feed.shared.find((item) => !item.own) ?? null;
  return (
    <div data-probe>
      {lead ? (
        <div data-lead>
          <span data-cohort>{lead.groupName}</span>
          <span data-body>{lead.body}</span>
        </div>
      ) : null}
      <span data-shared-count>{feed.shared.length}</span>
      <span data-archived-count>{feed.archived.length}</span>
    </div>
  );
}

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  forgetCohortMembership();
  forgetTogetherLists();
  net.cohorts = [];
  net.feed = { shared: [], archived: [] };
  net.askedCohorts = 0;
  net.askedFeed = 0;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const open = async () => {
  await act(async () => root.render(<MemoryRouter><Probe /></MemoryRouter>));
  for (let i = 0; i < 12; i += 1) {
    await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
  }
};

it('with 0 cohorts, Home never calls /api/lists/items and shows no broadcast prompt', async () => {
  await open();
  expect(net.askedCohorts).toBeGreaterThan(0);
  expect(net.askedFeed).toBe(0);
  expect(host.querySelector('[data-lead]')).toBeNull();
});

it('with a seated cohort and broadcasted items, useBroadcastFeed exposes cohort name + inspiration and archived count', async () => {
  net.cohorts = [{ id: 'cohort-1', name: 'SNUTI 2027', timezone: 'Asia/Seoul' }];
  net.feed = {
    shared: [
      {
        id: 'item-1',
        listId: 'list-1',
        listTitle: 'Opening talk',
        groupId: 'cohort-1',
        groupName: 'SNUTI 2027',
        position: 0,
        kind: 'text',
        body: 'Talk to just one person, and you may shake less.',
        secondaryText: null,
        attribution: null,
        url: null,
        revision: 1,
        saveTimes: 0,
        publishedAt: '2026-12-29T01:00:00.000Z',
        dismissedAt: null,
      },
    ],
    archived: [
      {
        id: 'item-2',
        listId: 'list-1',
        listTitle: 'Opening talk',
        groupId: 'cohort-1',
        groupName: 'SNUTI 2027',
        position: 1,
        kind: 'text',
        body: 'Passed item.',
        secondaryText: null,
        attribution: null,
        url: null,
        revision: 1,
        saveTimes: 0,
        publishedAt: '2026-12-29T01:00:00.000Z',
        dismissedAt: '2026-12-29T02:00:00.000Z',
      },
    ],
  };
  await open();
  expect(net.askedFeed).toBe(1);
  expect(host.querySelector('[data-cohort]')?.textContent).toBe('SNUTI 2027');
  expect(host.querySelector('[data-body]')?.textContent).toBe('Talk to just one person, and you may shake less.');
  expect(host.querySelector('[data-archived-count]')?.textContent).toBe('1');
});

it('in Home, main, and RequireAuth: left door is gone, broadcast arrives via center character with glasses, cohort UI is hidden from users, and CohortConsole is admin-only', () => {
  const home = readFileSync(resolve(__dirname, '../src/pages/Home.tsx'), 'utf8');
  /* No top-left Together / cohort corner door on Home */
  expect(home).not.toContain('data-door="together"');
  /* Center character shows broadcast bubble with thinking glasses and opens straight into One-by-one */
  expect(home).toContain('data-broadcast-bubble');
  expect(home).toContain('askingBroadcast');
  expect(home).toContain('simApiRef.current?.think((asking || askingBroadcast) && !mouthOpen)');
  expect(home).toContain('/lists/waiting?item=');
  /* Cohort Console in Settings is gated to verified admins only */
  expect(home).toContain("auth?.account?.isAdmin ? { onAdminHub: () => navigate('/admin') }");
  /* 내 영감 gets the programs they are in, one place each (no cohort Public/Private toggle) */
  expect(home).toContain('programs={conversationProfile.type === \'human\'');
  expect(home).not.toContain('cohort={cohort.seat');
  /* Cohort Console route requires admin, and /lists/waiting precedes /lists/:id */
  const main = readFileSync(resolve(__dirname, '../src/main.tsx'), 'utf8');
  expect(main).toContain('path="/cohort-console" element={<RequireAuth requireAdmin');
  /* and nobody is sent home from it without a word */
  expect(main.match(/path="\/cohort-console[^\n]*/g)!.filter((line) => !line.includes('requireAdmin cohortPlace refused={consoleRefused}'))).toEqual([]);
  expect(main.indexOf('path="/lists/waiting"')).toBeGreaterThan(-1);
  expect(main.indexOf('path="/lists/waiting"')).toBeLessThan(main.indexOf('path="/lists/:id"'));
  const gate = readFileSync(resolve(__dirname, '../src/components/RequireAuth.tsx'), 'utf8');
  expect(gate).not.toMatch(/Navigate to="\/week"/);
});

it('excludes own broadcasts from Home lead, refreshes on online/pageshow (never a timer), picks up a new seat on return, and tracks set-aside per lead item', async () => {
  const makeItem = (id: string, body: string, own = false) => ({
    id,
    listId: `list-${id}`,
    listTitle: 'Talk',
    groupId: 'cohort-1',
    groupName: 'SNUTI 2027',
    position: 0,
    kind: 'text' as const,
    body,
    secondaryText: null,
    attribution: null,
    url: null,
    revision: 1,
    saveTimes: 0,
    publishedAt: '2026-12-29T01:00:00.000Z',
    dismissedAt: null,
    own,
  });

  // 1. Starts with 0 cohorts -> 0 feed asks; admin adds user while app is open -> online picks up seat & feed!
  await open();
  expect(net.askedFeed).toBe(0);
  net.cohorts = [{ id: 'cohort-1', name: 'SNUTI 2027', timezone: 'Asia/Seoul' }];
  net.feed = { shared: [makeItem('own-1', 'My own broadcast', true), makeItem('item-1', 'Broadcast #1')], archived: [] };
  await act(async () => { window.dispatchEvent(new Event('online')); });
  for (let i = 0; i < 12; i += 1) {
    await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
  }
  expect(net.askedFeed).toBe(1);
  // Own broadcast stays in Shared (count 2), but Home lead skips own and shows item-1!
  expect(host.querySelector('[data-shared-count]')?.textContent).toBe('2');
  expect(host.querySelector('[data-body]')?.textContent).toBe('Broadcast #1');

  // 2. Per-item set-aside: setting aside item-1 keeps item-1 quiet while allowing a newer item-2 to surface
  setAsideBroadcast('account-a:self', 'item-1');
  expect(isBroadcastSetAside('account-a:self', 'item-1')).toBe(true);
  expect(isBroadcastSetAside('account-a:self', 'item-2')).toBe(false);

  // 3. Persisted pageshow (bfcache restore) refreshes feed and picks up Broadcast #2
  net.feed = { shared: [makeItem('item-2', 'Broadcast #2'), makeItem('item-1', 'Broadcast #1')], archived: [] };
  const ev = new Event('pageshow') as PageTransitionEvent;
  Object.defineProperty(ev, 'persisted', { value: true });
  await act(async () => { window.dispatchEvent(ev); });
  for (let i = 0; i < 8; i += 1) {
    await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
  }
  expect(net.askedFeed).toBe(2);
  expect(host.querySelector('[data-body]')?.textContent).toBe('Broadcast #2');
});

it('never registers a foreground polling timer for /api/lists/items (fake timers active BEFORE mount)', async () => {
  net.cohorts = [{ id: 'cohort-1', name: 'SNUTI 2027', timezone: 'Asia/Seoul' }];
  net.feed = { shared: [], archived: [] };
  vi.useFakeTimers();
  try {
    await act(async () => root.render(<MemoryRouter><Probe /></MemoryRouter>));
    for (let i = 0; i < 8; i += 1) {
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    }
    expect(net.askedFeed).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(15 * 60_000); });
    expect(net.askedFeed).toBe(1);
  } finally {
    vi.useRealTimers();
  }
});

it('Home resurfacing rule restores bubble after closing Saves, stays quiet on set-aside item, and surfaces a newer broadcast', async () => {
  const promptScope = `${scope.accountId}:self`;
  function HomeSurfaceHarness({ leadId, atNow }: { leadId: string | null; atNow: boolean }) {
    const [kind, setKind] = useState<'reading' | 'broadcast' | 'kept'>('reading');
    // Mirrors Home.tsx: leaving Home resets to reading without setting aside the lead item
    useLayoutEffect(() => {
      if (!atNow) setKind('reading');
    }, [atNow]);
    // Mirrors Home.tsx layout effect: restores broadcast before paint unless this exact lead is set aside
    useLayoutEffect(() => {
      if (!atNow || !leadId || kind !== 'reading') return;
      if (isBroadcastSetAside(promptScope, leadId)) return;
      setKind('broadcast');
    }, [atNow, leadId, kind]);
    const tapCreature = () => {
      const next = kind === 'broadcast' ? 'reading' : 'reading';
      if (kind === 'broadcast' && leadId) setAsideBroadcast(promptScope, leadId);
      setKind(next);
    };
    return (
      <div>
        <span data-kind>{kind}</span>
        <button type="button" data-tap onClick={tapCreature}>tap</button>
      </div>
    );
  }

  // Starts on broadcast for item-1; opening Saves (atNow=false) and closing (atNow=true) restores broadcast
  await act(async () => root.render(<HomeSurfaceHarness leadId="item-1" atNow={true} />));
  expect(host.querySelector('[data-kind]')?.textContent).toBe('broadcast');
  await act(async () => root.render(<HomeSurfaceHarness leadId="item-1" atNow={false} />));
  await act(async () => root.render(<HomeSurfaceHarness leadId="item-1" atNow={true} />));
  expect(host.querySelector('[data-kind]')?.textContent).toBe('broadcast');

  // Tapping creature off item-1 sets it aside; even closing Saves does NOT bring item-1 back
  await act(async () => host.querySelector<HTMLButtonElement>('[data-tap]')!.click());
  expect(host.querySelector('[data-kind]')?.textContent).toBe('reading');
  await act(async () => root.render(<HomeSurfaceHarness leadId="item-1" atNow={false} />));
  await act(async () => root.render(<HomeSurfaceHarness leadId="item-1" atNow={true} />));
  expect(host.querySelector('[data-kind]')?.textContent).toBe('reading');

  // A newer broadcast item-2 arrives -> immediately surfaces!
  await act(async () => root.render(<HomeSurfaceHarness leadId="item-2" atNow={true} />));
  expect(host.querySelector('[data-kind]')?.textContent).toBe('broadcast');
});
