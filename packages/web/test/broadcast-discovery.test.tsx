// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): only the persistence seam `lib/save-list-item`, the list dismiss API `lib/api/lists`, and the broadcast-feed change notification `lib/use-together-door`, so the real component’s explicit decisions and stale-owner boundaries can be tested without touching any server. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BroadcastDiscovery } from '../src/components/BroadcastDiscovery';
import type { ApiReaderBroadcastFeedItem } from '../src/lib/api/lists';

const actions = vi.hoisted(() => ({ save: vi.fn(), pass: vi.fn(), changed: vi.fn() }));
vi.mock('../src/lib/save-list-item', () => ({ saveListItem: actions.save }));
vi.mock('../src/lib/api/lists', async original => ({ ...await original<typeof import('../src/lib/api/lists')>(), dismissBroadcastItem: actions.pass }));
vi.mock('../src/lib/use-together-door', () => ({ notifyBroadcastFeedChanged: actions.changed }));

const scope = { accountId: 'fake-account', profileId: 'fake-profile' };
const item: ApiReaderBroadcastFeedItem = { id: 'shared-1', listId: 'l', listTitle: 'New quotes', groupId: 'g', groupName: 'Wednesday group', position: 0, kind: 'text', body: 'A little test inspiration.', secondaryText: null, attribution: null, url: null, revision: 1, saveTimes: 0, publishedAt: '', dismissedAt: null };
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
const decided = vi.fn();
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetAllMocks();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<BroadcastDiscovery key="owner-a:shared-1" item={item} scope={scope} locale="en-US" onDecided={decided} />));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const press = async (name: string) => act(async () => { host.querySelector<HTMLButtonElement>(`[data-act=${name}-broadcast]`)!.click(); });

it('frames source distinctly and only saves on explicit Save, advancing once', async () => {
  expect(host.textContent).toContain('New inspiration · Wednesday group');
  expect(actions.save).not.toHaveBeenCalled(); expect(actions.pass).not.toHaveBeenCalled();
  let finish!: () => void; actions.save.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await press('save'); await press('pass'); await press('save');
  expect(actions.save).toHaveBeenCalledTimes(1); expect(actions.pass).not.toHaveBeenCalled();
  expect(actions.save).toHaveBeenCalledWith({ scope, item }); expect(decided).not.toHaveBeenCalled();
  await act(async () => finish());
  expect(decided).toHaveBeenCalledExactlyOnceWith(item.id, true);
  expect(actions.changed).toHaveBeenCalledWith(scope.profileId);
});
it('passes without saving, keeps a failed card available for a retry', async () => {
  actions.pass.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
  await press('pass');
  expect(host.querySelector('[role=alert]')?.textContent).toBeTruthy(); expect(decided).not.toHaveBeenCalled();
  await press('pass'); expect(actions.pass).toHaveBeenCalledTimes(2);
  expect(actions.save).not.toHaveBeenCalled(); expect(decided).toHaveBeenCalledExactlyOnceWith(item.id, false);
});
it('an old owner decision cannot advance the new owner card', async () => {
  let finish!: () => void; actions.save.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await press('save');
  await act(async () => root.render(<BroadcastDiscovery key="owner-b:shared-2" item={{ ...item, id: 'shared-2', body: 'Another fake owner’s inspiration.' }} scope={{ ...scope, profileId: 'profile-b' }} locale="ko-KR" onDecided={decided} />));
  await act(async () => finish());
  expect(decided).not.toHaveBeenCalled(); expect(host.textContent).toContain('새로운 영감'); expect(host.textContent).not.toContain(item.body);
});
