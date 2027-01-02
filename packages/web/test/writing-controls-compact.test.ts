/**
 * The same quiet bottom controls for writing a note or a chat. The mobile
 * Back target must not extend into the editable field.
 * WHAT THIS MOCKS, AND WHY: nothing; reads the shipping styles. Real browser
 * component fixtures separately measure tap targets in both languages.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, '../src/styles/chat.css'), 'utf8');
const material = readFileSync(resolve(__dirname, '../src/styles/material.css'), 'utf8');
const shared = '.chat-bar:is(.waka-compose-row, .waka-note-row),\n.chat-page .chat-bar';

it('gives the note and chat rows one compact geometry and quiet material', () => {
  expect(css).toContain(shared + ' { --bar-height: calc(var(--sp-44) + 2 * var(--sp-4)); }');
  expect(material).toContain(shared + ',\n:is(.waka-account, .waka-days-card) .waka-surface-foot,\n.waka-over:is(.waka-days-card, .waka-over--chats) {\n  --mat-raised:');
  expect(css).toMatch(/\.chat-pill\[data-note-bar\] .waka-note-bar-tools .waka-dock-tool,[^{}]*\{[^}]*min-width: var\(--sp-44\); min-height: var\(--sp-44\)/);
});

it('keeps the send and recording slots aligned, and the field clear of Back', () => {
  expect(css).toMatch(/\.chat-dictate \{ width: calc\(var\(--sp-56\) \+ var\(--sp-4\)\); \}/);
  expect(css).toMatch(/\.chat-pebble \{[^}]*min-width: calc\(var\(--sp-56\) \+ var\(--sp-4\)\); height: var\(--sp-44\)/);
  expect(css).toMatch(/\.chat-pill\.chat-pill\[data-note-bar\] \{ padding-inline-start: calc\(var\(--bar-height\) \+ var\(--sp-4\)\); \}/);
  expect(css).toMatch(/\[data-long\] \{ justify-content: flex-end; padding-inline-start: var\(--sp-20\); row-gap: var\(--sp-4\); \}/);
});
