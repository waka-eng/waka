/**
 * AN OPENED SAVE IS THE NOTE IT WAS WRITTEN AS (audit batch A, NOTE-01 to
 * NOTE-06, 2026-12-27).
 *
 * Held here:
 *   NOTE-01  on a desk the "more" menu opens upward from the bar, so Delete
 *            is on the window; a phone's sheet is not touched;
 *   NOTE-02  pictures share the words' column, one gap between them, at most
 *            45% of the window tall on a desk and on a phone, and the ground
 *            closes over what scrolls behind the bar;
 *   NOTE-03  "not used" and its trouble line sit in the words' column, and
 *            the trouble line does not call the act an answer;
 *   NOTE-04  a save with something attached and no words has no 40vh of
 *            nothing above its link, and a link wears the save card;
 *   NOTE-05  a recording is played by the page's own press and line of
 *            lights, never the browser's white player;
 *   NOTE-06  a link with no title is its host and its path, never the whole
 *            address;
 *   and a picture or a recording with no name is called 사진 / 녹음 to a
 *   Korean reader, not "Photo" / "Recording".
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the shipped sheet
 * and sources as text and calls two pure functions.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { shownAttachmentLabel } from '../src/lib/attachment-label';
import { linkWords } from '../src/lib/link-words';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string) => readFileSync(resolve(here, '../src', path), 'utf8');
const css = read('styles/claims.css').replace(/\/\*[\s\S]*?\*\//g, '');
const body = (selector: string) => css.split(selector + ' {')[1]?.split('}')[0] ?? '';

describe('an opened save', () => {
  it('opens its "more" menu upward on a desk, and leaves the phone\'s sheet alone', () => {
    expect(css).toMatch(/@media not \(pointer: coarse\) \{\s*\.waka-note-bar \.jar-note-actions > \.waka-add-menu\.jar-draft-menu \{ top: auto; bottom: calc\(100% \+ var\(--sp-12\)\);/);
    expect(css).toMatch(/@media \(pointer: coarse\) \{\s*\.jar-note-actions > \.waka-add-menu\.jar-draft-menu \{\s*position: fixed;/);
  });

  it('draws pictures in the words\' column with one gap, capped on a desk and on a phone', () => {
    expect(body('.waka-over--note .waka-note-picture')).toMatch(/width: 100%; max-width: var\(--bar-width\); margin: 0 auto var\(--sp-8\);/);
    /* declared once, before the phone's column rule, so that rule still wins */
    expect(css.split('.waka-over--note .waka-note-picture {').length - 1).toBe(1);
    expect(css.indexOf('.waka-over--note .waka-note-picture {')).toBeLessThan(css.indexOf('.waka-over--note :is(.waka-note-page, .waka-note-loading'));
    expect(css).toMatch(/@media \(min-height: 560px\) \{\s*\.waka-note-picture \.waka-note-picture-open \{ width: min\(100%, max\(68dvh \* var\(--pic-ratio, 1\), \(68dvh \* var\(--pic-ratio, 1\) - 94%\) \* 999\)\); \}/);
    expect(body('.waka-over--note .waka-over-one > .waka-note-row::before')).toMatch(/background: linear-gradient\(to bottom, transparent, var\(--bg\)/);
  });

  it('keeps "not used" and its trouble in the words\' column, and does not call it an answer', () => {
    expect(body('.waka-over--note .waka-inspiration-relevance')).toMatch(/max-width: var\(--bar-width\); margin: 0 auto var\(--sp-8\);\s*font-size: var\(--t-ui\);/);
    const control = read('components/InspirationRelevanceControl.tsx');
    expect(control).toContain("say('worldInspirationRelevanceFailed')");
    expect(control).not.toContain('worldReviewAnswerFailedBeside');
    for (const locale of ['en-US', 'ko-KR']) expect(JSON.parse(read(`lib/i18n/messages/${locale}.json`)).worldInspirationRelevanceFailed).toBeTruthy();
  });

  it('gives a save with something attached no empty floor, and a link the save card', () => {
    expect(css).toMatch(/\.waka-over--note:has\(\.jar-attachment-preview, \.waka-note-picture, \.jar-saved-attachment\) \.waka-note-page \{ min-height: 1lh; flex-shrink: 0; \}/);
    const card = css.split('.waka-over--note .jar-attachment-preview {').pop()!.split('}')[0]!;
    expect(card).toMatch(/border: 0;\s*border-radius: var\(--save-card-r\);\s*background: var\(--save-card-fill\);/);
  });

  it('plays a recording with its own press, never the browser\'s player', () => {
    const source = read('components/InspirationAttachments.tsx');
    expect(source).not.toMatch(/<audio[^>]*\scontrols/);
    expect(source).toContain('className="waka-voice-press"');
    expect(body('.waka-voice-line > i[data-lit]')).toMatch(/opacity: 1;/);
  });

  it('says a link with no title as its host and its path', () => {
    const bare = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf&index=4';
    expect(linkWords({ title: bare, label: bare, original: bare, fallback: 'Saved link' })).toEqual({ title: 'youtube.com', where: '/watch' });
    expect(linkWords({ title: null, label: bare, original: bare, fallback: 'Saved link' })).toEqual({ title: 'youtube.com', where: '/watch' });
    expect(linkWords({ title: 'How to Do Great Work', label: bare, siteName: null, original: 'https://paulgraham.com/greatwork.html', fallback: 'Saved link' })).toEqual({ title: 'How to Do Great Work', where: 'paulgraham.com' });
    expect(linkWords({ title: null, label: null, original: null, fallback: 'Saved link' })).toEqual({ title: 'Saved link', where: '' });
    expect(linkWords({ title: null, label: null, original: 'https://example.com/', fallback: 'Saved link' })).toEqual({ title: 'example.com', where: '' });
  });

  it('calls a picture or a recording with no name what it is, in the reader\'s language', () => {
    expect(shownAttachmentLabel('ko-KR', { type: 'image', label: 'Photo', unnamed: true })).toBe('사진');
    expect(shownAttachmentLabel('ko-KR', { type: 'audio', label: 'Recording', unnamed: true })).toBe('녹음');
    expect(shownAttachmentLabel('en-US', { type: 'image', label: 'Photo', unnamed: true })).toBe('Photo');
    expect(shownAttachmentLabel('ko-KR', { type: 'image', label: 'IMG_4001.jpg' })).toBe('IMG_4001.jpg');
    expect(read('lib/data.ts')).toMatch(/unnamed: true/);
  });
});
