// @vitest-environment jsdom
/** THE APP'S SHEET COMES AFTER THE PAGE A PRESS OPENS (2026-12-30, `lib/dress.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). Nothing. jsdom fetches no sheet, so the
 * test says when one has landed or has not. */
import { beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => { vi.resetModules(); document.head.innerHTML = ''; });
const links = () => [...document.head.querySelectorAll('link')];

it('is no wait where nothing was held back', async () => {
  const { dressed } = await import('../src/lib/dress');
  await dressed();
  expect(links()).toHaveLength(0);
});
it('stands in its place asking for nothing, then comes there', async () => {
  const { dressed, dressLater } = await import('../src/lib/dress');
  dressLater(['/assets/main.css']);
  document.head.append(Object.assign(document.createElement('style'), { id: 'page' }));
  expect(document.querySelector('link[href="/assets/main.css"][rel="stylesheet"]')!.hasAttribute('disabled')).toBe(true);
  const here = vi.fn(), coming = dressed().then(here);
  void dressed();
  const real = links().find((link) => !link.hasAttribute('disabled'))!;
  await Promise.resolve();
  expect(here).not.toHaveBeenCalled();
  real.onload!(new Event('load')); await coming;
  expect(links()).toEqual([real]);
  expect(real.nextElementSibling!.id).toBe('page');
});
it('one that did not come keeps nobody waiting, and is asked for again', async () => {
  const { dressed, dressLater } = await import('../src/lib/dress');
  dressLater(['/assets/main.css']);
  const first = dressed(), real = links().find((link) => !link.hasAttribute('disabled'))!;
  real.onerror!(new Event('error')); await first;
  void dressed();
  expect(links().filter((link) => !link.hasAttribute('disabled'))).toHaveLength(1);
});
