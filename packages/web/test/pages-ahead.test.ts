/** THE PAGE'S CODE LEAVES WITH THE DOCUMENT (2026-12-28, `pages-ahead.ts`). A
 * person who is known here gets the files of the page they are opening in the
 * first trip and not in a second one; a page they are not opening costs
 * nothing, and the door costs nothing at all.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). The bundle is a hand-made one, because a
 * real build takes ten seconds; the address, the device's storage and the
 * document's head are stand-ins the script writes to. The plugin
 * (`pages-ahead`) and the script it puts in the page are the real ones, and the script is run. */
import { runInNewContext } from 'node:vm';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { pagesAhead, VIEWER_KEY } from '../pages-ahead';

const chunk = (fileName: string, facadeModuleId: string | null, imports: string[] = [], css: string[] = [], isEntry = false) =>
  ({ type: 'chunk', fileName, isEntry, facadeModuleId, imports, viteMetadata: { importedCss: new Set(css) } });
const bundle = Object.fromEntries([
  chunk('assets/index.js', '/x/index.html', ['assets/shared.js'], ['assets/index.css'], true),
  chunk('assets/shared.js', null),
  chunk('assets/Home.js', '/x/src/pages/Home.tsx', ['assets/index.js', 'assets/shared.js', 'assets/both.js'], ['assets/Home.css']),
  chunk('assets/Week.js', '/x/src/pages/Week.tsx', ['assets/both.js']),
  chunk('assets/Welcome.js', '/x/src/components/onboarding/Welcome.tsx', ['assets/index.js']),
  chunk('assets/both.js', null),
].map((one) => [one.fileName, one]));
const page = '<html><head><meta charset="utf-8"><script type="module" src="/assets/index.js"></script><link rel="modulepreload" href="/assets/shared.js"><link rel="preload" as="font" href="/a"><link rel="preload" as="font" href="/b"><link rel="preload" as="font" href="/c"><link rel="preload" as="font" href="/d"><link rel="stylesheet" href="/assets/index.css"></head><body></body></html>';
const build = (all: object = bundle) => (pagesAhead().transformIndexHtml as unknown as { handler: (html: string, ctx: { bundle: object }) => string }).handler(page, { bundle: all });
const known = JSON.stringify({ account: { id: 'a', onboardingCompletedAt: '2026-12-01' }, profile: { id: 'p' } });
const asked = (pathname: string, viewer: string | null, landed = 3) => {
  const script = /<script>([\s\S]*?)<\/script>/.exec(build())![1]!, links: Array<{ rel: string; href: string }> = [], heard = new Set<(event: object) => void>();
  runInNewContext(script, { location: { pathname }, localStorage: { getItem: (key: string) => (key === VIEWER_KEY ? viewer : null) },
    document: { addEventListener: (_name: string, hear: () => void) => heard.add(hear), removeEventListener: (_name: string, hear: () => void) => heard.delete(hear), createElement: () => ({}), head: { appendChild: (link: never) => links.push(link) } }, JSON });
  for (let at = 0; at < landed; at++) for (const hear of [...heard]) hear({ target: { tagName: 'LINK' } });
  return links.map((link) => `${link.rel} ${link.href}`);
};

it('names home’s files, once each, for somebody this device knows', () => {
  expect(asked('/', known)).toEqual(['modulepreload /assets/Home.js', 'preload /assets/Home.css', 'modulepreload /assets/both.js']);
});
it('names only the page being opened', () => {
  expect(asked('/week', known)).toEqual(['modulepreload /assets/Week.js', 'modulepreload /assets/both.js']);
  expect(asked('/', null)).toEqual(['modulepreload /assets/Welcome.js']);
  for (const [path, viewer] of [['/login', null], ['/login', known], ['/week', null], ['/principles', null]] as const) expect(asked(path, viewer)).toEqual([]);
});
it('asks for nothing when what the device holds cannot be read, or nobody finished signing up', () => {
  expect(asked('/', '{')).toEqual([]);
  expect(asked('/', JSON.stringify({ account: { id: 'a', onboardingCompletedAt: null } }))).toEqual([]);
});
it('asks as the document’s own last files land, not among the first and not after them', () => {
  /* six files named here, the last four still on their way at the second */
  expect(asked('/', known, 1)).toEqual([]);
  expect(asked('/', known, 2)).toHaveLength(3);
  expect(asked('/', known, 6)).toHaveLength(3); // once
});
it('stands before the first stylesheet, which would hold it back', () => {
  const html = build();
  expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('<link'));
  expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('type="module"'));
});
it('the build stops if one of these pages stops being a file of its own', () => {
  const { 'assets/Home.js': _home, ...rest } = bundle;
  expect(() => build(rest)).toThrow(/Home\.tsx/);
  for (const file of ['src/pages/Home.tsx', 'src/pages/Week.tsx', 'src/components/onboarding/Welcome.tsx']) expect(existsSync(resolve(__dirname, '..', file))).toBe(true);
  expect(readFileSync(resolve(__dirname, '../vite.config.ts'), 'utf8')).toMatch(/pagesAhead\(\)/);
  expect(readFileSync(resolve(__dirname, '../src/lib/auth-context.tsx'), 'utf8')).toContain(`"${VIEWER_KEY}"`);
});
