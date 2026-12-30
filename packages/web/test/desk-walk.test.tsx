// @vitest-environment jsdom
/**
 * THE DESK'S OWN WALK (2026-12-29; docs/six-laws.md, Laws 1, 3, 5 and 6): a
 * mouse is answered before it presses, a mark with no word says its name, the
 * keyboard's place is kept when a page closes, and a public page is a page.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `matchMedia` says whether there is a
 * mouse (jsdom has no pointer), and a small page stands in for home so the
 * focus rule is asked by itself. The stylesheet is read as text; what it
 * draws was looked at in a browser at 1000x800, 1440x900, 800x600 and 390.
 */
import { act, useState } from 'react';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BackChevron } from '../src/components/BackChevron';
import { Unfolding } from '../src/components/onboarding/Skeleton';
import { NoteBarAttach } from '../src/components/NoteBar';
import { useFocusComesBack } from '../src/lib/desk-focus';

const source = (file: string) => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src', file), 'utf8');
const css = source('styles/claims.css').replace(/\/\*[\s\S]*?\*\//g, '');
let mouse = true, host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  mouse = true; vi.useFakeTimers();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: mouse && /pointer: fine/.test(query), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

let go: (next: { away?: boolean; drawn?: string | null; still?: boolean }) => void;
/** Home: one door, which can be drawn again under another name or not at all, and stays inert a moment after a page goes. */
function Home(): JSX.Element {
  const [at, setAt] = useState<{ away: boolean; drawn: string | null; still: boolean }>({ away: false, drawn: 'Chat', still: false });
  go = next => setAt(was => ({ ...was, ...next }));
  useFocusComesBack(at.away);
  return <><div {...(at.still ? { hidden: true } : {})}>{at.drawn ? <button key={at.drawn} className="door" disabled={at.still}>{at.drawn}</button> : null}<button className="other">Other</button></div>
    {at.away ? <section data-jar-surface="1"><input aria-label="page" /></section> : null}</>;
}
const door = () => host.querySelector<HTMLButtonElement>('.door')!;
const visit = async () => {
  await act(async () => root.render(<Home />));
  door().focus();
  await act(async () => go({ away: true, still: true }));
  host.querySelector<HTMLInputElement>('[aria-label="page"]')!.focus();
};

it('gives focus back to the door a page was opened from, once home can take it', async () => {
  await visit();
  await act(async () => go({ away: false }));
  expect(document.activeElement, 'a door that cannot take focus yet took it').toBe(document.body);
  await act(async () => go({ still: false }));
  await act(async () => { vi.advanceTimersByTime(200); });
  expect(document.activeElement).toBe(door());
});

it('finds the door by its place when home has another line on it, and leaves focus that has gone somewhere else', async () => {
  await visit();
  await act(async () => go({ away: false, still: false, drawn: 'Another line' }));
  await act(async () => { vi.advanceTimersByTime(2000); });
  expect(document.activeElement).toBe(door());
  await act(async () => go({ away: true }));
  await act(async () => go({ away: false }));
  host.querySelector<HTMLButtonElement>('.other')!.focus();
  await act(async () => { vi.advanceTimersByTime(2000); });
  expect(document.activeElement).toBe(host.querySelector('.other'));
});

it('gives a phone its place back unseen, from the tap itself, and never a field that would raise the keyboard', async () => {
  /* 2026-12-29: this said a phone is left as it was. VoiceOver stands where
     focus is, so it is given back there too; what is held now is that it is
     never drawn, and that an iPhone's tap (which focuses nothing) is enough. */
  mouse = false;
  await act(async () => root.render(<Home />));
  await act(async () => { door().dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await act(async () => go({ away: true, still: true }));
  expect(document.activeElement).toBe(document.body);
  await act(async () => go({ away: false, still: false }));
  await act(async () => { vi.advanceTimersByTime(2000); });
  expect(document.activeElement).toBe(door());
  expect(door().hasAttribute('data-focus-quiet'), 'a phone would draw it').toBe(true);
  door().blur();
  expect(door().hasAttribute('data-focus-quiet')).toBe(false);
  await act(async () => root.render(<Unfolding open={false}><input name="email" /></Unfolding>));
  await act(async () => root.render(<Unfolding open><input name="email" /></Unfolding>));
  expect(document.activeElement).toBe(document.body);
});

it('puts the caret in the first field the sign-in page unfolds, at a desk', async () => {
  await act(async () => root.render(<Unfolding open={false}><input name="email" /></Unfolding>));
  await act(async () => root.render(<Unfolding open><input name="email" /></Unfolding>));
  expect(document.activeElement).toBe(host.querySelector('input'));
});

it('names every mark that has no word beside it, and a dimmed one says why instead', async () => {
  await act(async () => root.render(<><BackChevron locale="ko-KR" onBack={() => undefined} /><NoteBarAttach photoLabel="사진" fileLabel="파일" onPhotos={() => undefined} onFiles={() => undefined} /></>));
  expect([...host.querySelectorAll('button')].map(button => button.title)).toEqual([host.querySelector('.waka-back .sr-only')!.textContent, '사진', '파일']);
  await act(async () => root.render(<NoteBarAttach photoLabel="사진" title="여섯 개까지예요." disabled />));
  expect(host.querySelector('button')!.title).toBe('여섯 개까지예요.');
  /* Read from the source, one line each: every icon-only press in these files. */
  for (const [file, marks] of Object.entries({
    'components/Menu.tsx': ['waka-corner--settings"[^>]*'], 'components/LineMore.tsx': ['waka-home-bar-round"[^>]*'],
    'components/SavesOverlay.tsx': ['waka-days-find-open"[^>]*'], 'components/ConversationsOverlay.tsx': ['waka-days-find-open"[^>]*', 'waka-row-more"[^>]*'],
    'components/NoteTools.tsx': ['jar-note-actions-trigger"[^>]*'], 'components/InspirationAttachments.tsx': ['waka-voice-press"[^>]*'],
  })) for (const mark of marks) expect(source(file), `${file}: ${mark}`).toMatch(new RegExp(mark + ' title='));
});

it('answers a pointer with light, only where there is one', () => {
  const at = css.indexOf('.waka-note-bar .waka-dock-tool:hover:not(:disabled)');
  expect(at, 'the bar\'s tools say nothing under a mouse').toBeGreaterThan(0);
  expect(css.lastIndexOf('@media (hover: hover) and (pointer: fine) {', at), 'a phone keeps a hover on its last tap').toBeGreaterThan(css.lastIndexOf('@layer', at));
  for (const said of ['.waka-line-ask:hover', '.waka-voice .waka-voice-press:hover', '.waka-settings-picks:hover']) expect(css.slice(at - 200, at + 1600), said).toContain(said);
  expect(css, 'Tab reaches the creature and nothing shows it').toMatch(/\.jar-char-press:focus-visible, \.waka-companion > \.waka-companion-press:focus-visible \{\s*box-shadow:/);
});

it('lets a photo with no words be its own card, side by side, from 641px up', () => {
  /* 2026-12-30: on every width it is its own card; from 641px up it keeps its own width too. */
  expect(css).toMatch(/\[data-shape="alone"\] > \.waka-list-row\.waka-thread-row\.waka-days-save \{ padding: 0; background: none; \}/);
  const at = css.indexOf('.waka-days-saves > li[data-shape="alone"] { flex: 0 0 auto; }');
  expect(at).toBeGreaterThan(0);
  expect(css.lastIndexOf('@media', at)).toBe(css.lastIndexOf('@media (min-width: 641px) {', at));
});

it('gives the small Public word a name no part of the public page has, and the page no rules to undo it', () => {
  const names = (file: string) => new Set([...source(file).matchAll(/className="([^"]*)"/g)].flatMap(match => match[1]!.split(' ')).filter(name => name.startsWith('waka-')));
  const page = names('pages/PublicProfile.tsx');
  expect(page).toContain('waka-public');
  expect([...names('components/PublicChoice.tsx')].filter(name => page.has(name))).toEqual([]);
  expect(css, 'a rule for a control is on the page').not.toMatch(/\.waka-public(?![\w-])/);
});

it('says the public page\'s line in the bubble home says its lines in', () => {
  expect(source('pages/PublicProfile.tsx')).toMatch(/<h1 className="jar-char-bubble-of waka-public-title">/);
  const said = [...css.matchAll(/\.waka-public-bubble[^{]*\{([^}]*)\}/g)].map(rule => rule[1]).join('');
  expect(said, 'the bubble has a side of its own').not.toMatch(/text-align|align-items/);
  expect(css).toMatch(/\.waka-public-bubble \{ max-width: min\(320px, 100%\); \}/);
});

it('says the notepad\'s field to a screen reader as it is said to eyes, in both languages', () => {
  const words = (language: string) => JSON.parse(source(`lib/i18n/messages/${language}.json`)) as Record<string, string>;
  expect(words('ko-KR').worldComposeBodyPlaceholder).toBe('영감 저장');
  expect(source('components/ComposeBlocks.tsx')).toContain("aria-label={say('worldComposeBodyPlaceholder')}");
  expect(source('components/InspirationComposer.tsx')).toMatch(/jar-inspiration-composer"[^>]*aria-label=\{say\('worldComposeBodyPlaceholder'\)\}/);
  expect(source('pages/Home.tsx')).toMatch(/aria-label=\{say\(standingAsAgent \? 'worldKeepPlaceholderAgent' : 'worldKeepPlaceholderMine'\)\}/);
});

it('draws every ⋯ menu of a thing alike: its words and no mark', () => {
  for (const file of ['components/LineMore.tsx', 'components/NoteTools.tsx', 'components/ConversationsOverlay.tsx']) {
    const rows = source(file).match(/className="waka-add-row"[^]*?<\/button>/g) ?? [];
    expect(rows.length, `${file} has no menu row to read`).toBeGreaterThan(0);
    for (const row of rows) expect(row, `${file} draws a mark in its menu`).not.toContain('HomeActionIcon');
  }
});

it('turns the browser’s own box over a press off once, for everything', () => {
  const said = ['global', 'claims', 'chrome', 'home', 'chat', 'material', 'onboarding'].flatMap(sheet => source(`styles/${sheet}.css`).match(/-webkit-tap-highlight-color:[^;]+/g) ?? []);
  expect(said).toEqual(['-webkit-tap-highlight-color: transparent']);
  expect(source('styles/global.css')).toMatch(/\nhtml \{[^}]*-webkit-tap-highlight-color: transparent;/);
});
