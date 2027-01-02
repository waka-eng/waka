// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): the inspiration reflection API `lib/api/inspirations` is the persistence seam; real typed-answer owner storage and the real component verify draft safety and explicit, idempotent submission. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PastReflection } from '../src/components/PastReflection';
import { readTyped } from '../src/lib/typed-answers';

const net = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock('../src/lib/api/inspirations', async original => ({ ...await original<typeof import('../src/lib/api/inspirations')>(), addInspirationReflection: net.add }));

const scope = { accountId: 'test-owner-a', profileId: 'test-profile-a' };
const id = 'past-a', saved = vi.fn();
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
const render = async (nextScope = scope, nextId = id) => act(async () => root.render(<PastReflection key={`${nextScope.accountId}:${nextId}`} id={nextId} scope={nextScope} locale="en-US" onSaved={saved} />));
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetAllMocks(); localStorage.clear();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host); await render();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const press = async (word: string) => act(async () => { [...host.querySelectorAll('button')].find(button => button.textContent === word)!.click(); });
const write = async (text: string) => act(async () => { const area = host.querySelector('textarea')!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, text); area.dispatchEvent(new Event('input', { bubbles: true })); });

it('cancel preserves the owner and note draft; nothing saves until explicitly submitted', async () => {
  await press('Add a thought'); await write('I have learned something new.'); await press('Cancel');
  expect(net.add).not.toHaveBeenCalled();
  await press('Add a thought'); expect(host.querySelector('textarea')?.value).toBe('I have learned something new.');
  net.add.mockResolvedValue({});
  await press('Save');
  expect(net.add).toHaveBeenCalledWith(id, { question: expect.any(String), answer: 'I have learned something new.' }, { profile: scope.profileId, requestId: expect.any(String) });
  expect(readTyped(scope, `pastReflection:${id}`)).toBeNull(); expect(saved).toHaveBeenCalledTimes(1);
});
it('a retry uses the same idempotency key; different owner does not receive draft or navigation', async () => {
  await press('Add a thought'); await write('Another private test thought.');
  net.add.mockRejectedValueOnce(new Error('offline'));
  await press('Save'); expect(host.querySelector('[role=alert]')).not.toBeNull();
  let done!: () => void; net.add.mockReturnValue(new Promise(resolve => { done = resolve; }));
  await press('Save');
  expect(net.add.mock.calls[0]![2].requestId).toBe(net.add.mock.calls[1]![2].requestId);
  await render({ accountId: 'test-owner-b', profileId: 'test-profile-b' }, 'past-b');
  await press('Add a thought'); expect(host.querySelector('textarea')?.value).toBe('');
  await act(async () => done());
  expect(saved).not.toHaveBeenCalled(); expect(host.querySelector('textarea')?.value).toBe('');
});
