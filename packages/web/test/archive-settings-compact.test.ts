/**
 * Settings and the dated archive use compact controls without losing state
 * text, save previews, or the chronology that groups the saves.
 * WHAT THIS MOCKS, AND WHY: nothing; reads shipping styles. Real Chromium
 * fixtures separately measure label bounds, taps and thumbnails.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, '../src/styles/claims.css'), 'utf8');
it('allows the label of a settings row and a long state to wrap without overlap', () => {
  expect(css).toMatch(/\.waka-settings-row > span:first-child:not\(\.waka-settings-state\) \{[^}]*min-width: 0; overflow-wrap: anywhere/);
  expect(css).toMatch(/\.waka-settings-state \{[^}]*min-width: 0; overflow-wrap: anywhere/);
  expect(css).toContain('.waka-settings-row > .waka-settings-state:not(:only-child) { max-width: 58%; text-align: end; }');
});
it('keeps the lighter date thread and archive cards at an accessible target size', () => {
  expect(css).toMatch(/:is\(\.waka-days-card, \.waka-over--chats\) \{[^}]*--save-card-r: var\(--sp-14\);[^}]*--save-card-pad: var\(--save-card-pad-y\) var\(--save-card-pad-x\);/);
  expect(css).toMatch(/\.waka-list-row\.waka-thread-row \{[^}]*min-height: var\(--sp-44\)/);
  const sizes = [...css.matchAll(/\.waka-days-light--[0123] \{ --dot: (\d+)px;/g)].map(match => Number(match[1]));
  expect(sizes).toEqual([5, 6, 8, 10]);
  expect(css).toContain('.waka-days-light--today { --dot: 12px; }');
});
it('makes only a single picture with words compact, not picture-only or multi-picture saves', () => {
  const match = '.waka-days-card .waka-days-save--picture:has(> .waka-days-pictures > .waka-days-frame:only-child):has(> .waka-days-words)';
  expect(css).toContain(match + ' { flex-direction: row; align-items: center; }');
  expect(css).toContain(match + ' { flex-direction: column; align-items: stretch; }');
  expect(css).toContain('@container archive-thread (max-width: 12rem)');
});

it('keeps both bottom navigation doors the same 48px size in the archive', () => {
  expect(css).toContain('.waka-over:is(.waka-days-card, .waka-over--chats) { --bar-height: var(--sp-48);');
  expect(css).toMatch(/\.waka-days-find-open\.waka-days-find-open \{[^}]*width: var\(--bar-height\); border-radius: 50%; background: var\(--mat-raised\)/);
});
