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
import { FIRST_READS, pagesAhead, VIEWER_KEY } from '../pages-ahead';

const chunk = (fileName: string, facadeModuleId: string | null, imports: string[] = [], css: string[] = [], isEntry = false) =>
  ({ type: 'chunk', fileName, isEntry, facadeModuleId, imports, viteMetadata: { importedCss: new Set(css) } });
const bundle = Object.fromEntries([
  chunk('assets/index.js', '/x/index.html', ['assets/shared.js'], ['assets/index.css'], true),
  chunk('assets/shared.js', null),
  ...['one', 'two', 'three', 'four'].map((name) => chunk(`assets/${name}.js`, null)),
  chunk('assets/Home.js', '/x/src/pages/Home.tsx', ['assets/index.js', 'assets/shared.js', 'assets/both.js'], ['assets/Home.css']),
  chunk('assets/Week.js', '/x/src/pages/Week.tsx', ['assets/both.js']),
  chunk('assets/Welcome.js', '/x/src/components/onboarding/Welcome.tsx', ['assets/index.js']),
  chunk('assets/both.js', null),
  { type: 'asset', fileName: 'assets/font-files.css', names: ['font-files.css'] },
].map((one) => [one.fileName, one]));
const page = '<html><head><meta charset="utf-8"><script type="module" src="/assets/index.js"></script><link rel="modulepreload" href="/assets/shared.js"><link rel="modulepreload" href="/assets/one.js"><link rel="modulepreload" href="/assets/two.js"><link rel="modulepreload" href="/assets/three.js"><link rel="modulepreload" href="/assets/four.js"><link rel="preload" as="font" href="/a.woff2"><link rel="preload" as="font" href="/b.woff2"><link rel="preload" as="font" href="/c.woff2"><link rel="preload" as="font" href="/d.woff2"><link rel="stylesheet" href="/assets/index.css"></head><body></body></html>';
const build = (all: object = bundle) => (pagesAhead().transformIndexHtml as unknown as { handler: (html: string, ctx: { bundle: object }) => string }).handler(page, { bundle: all });
const known = JSON.stringify({ account: { id: 'a', onboardingCompletedAt: '2026-12-01' }, profile: { id: 'p', type: 'human' } });
const FACES = ['preload /assets/font-files.css', 'preload /a', 'preload /b', 'preload /c', 'preload /d'].map((one) => one.replace(/\/([abcd])$/, '/$1.woff2'));
type Link = { rel: string; href: string; onload?: () => void; onerror?: () => void };
/** What the script asks for: the links it writes, and the reads it sends. `arrive`: how many of those links' files came, in order. */
const run = (pathname: string, viewer: string | null, landed = 6, arrive = 0) => {
  const script = /<script>([\s\S]*?)<\/script>/.exec(build())![1]!, links: Link[] = [], sent: Array<[string, RequestInit]> = [], heard = new Set<(event: object) => void>(), view: { __wakaAsked?: { sent: Record<string, unknown> } } = {};
  runInNewContext(script, { window: view, performance: { now: () => 7 }, fetch: (url: string, init: RequestInit) => { sent.push([url, init]); return Promise.reject(new Error('offline')); }, location: { pathname }, localStorage: { getItem: (key: string) => (key === VIEWER_KEY ? viewer : null) },
    document: { addEventListener: (_name: string, hear: () => void) => heard.add(hear), removeEventListener: (_name: string, hear: () => void) => heard.delete(hear), createElement: () => ({}), head: { appendChild: (link: never) => links.push(link) } }, JSON });
  for (let at = 0; at < landed; at++) for (const hear of [...heard]) hear({ target: { tagName: 'LINK' } });
  for (let at = 0; at < arrive; at++) (at % 2 ? links[at]!.onerror : links[at]!.onload)!();
  return { links: links.map((link) => `${link.rel} ${link.href}`), sent, kept: Object.keys(view.__wakaAsked?.sent ?? {}) };
};
const asked = (pathname: string, viewer: string | null, landed = 6) => run(pathname, viewer, landed).links;

it('names home’s files, once each, for somebody this device knows', () => {
  expect(asked('/', known)).toEqual(['modulepreload /assets/Home.js', 'preload /assets/Home.css', 'modulepreload /assets/both.js']);
});
it('names only the page being opened', () => {
  expect(asked('/week', known)).toEqual(['modulepreload /assets/Week.js', 'modulepreload /assets/both.js']);
  expect(asked('/', null)).toEqual(['modulepreload /assets/Welcome.js']);
  for (const [path, viewer] of [['/login', null], ['/login', known], ['/week', null], ['/principles', null]] as const) expect(asked(path, viewer), path).toEqual(FACES);
});
it('asks for nothing when what the device holds cannot be read, or nobody finished signing up', () => {
  expect(asked('/', '{')).toEqual(FACES);
  expect(asked('/', JSON.stringify({ account: { id: 'a', onboardingCompletedAt: null } }))).toEqual(FACES);
});
it('asks as the document’s own last files land, not among the first and not after them', () => {
  /* six files named here (the typeface's are not among them), the last four still on their way at the second */
  expect(asked('/', known, 1)).toEqual([]);
  expect(asked('/', known, 2)).toHaveLength(3);
  expect(asked('/', known, 6)).toHaveLength(3); // once
});
it('brings the typeface after the page it dresses, whether or not each of the page’s files came', () => {
  expect(build()).not.toMatch(/<link[^>]*as="font"/); // not among the document's own first files
  expect(run('/', known, 6, 2).links).toHaveLength(3);
  expect(run('/', known, 6, 3).links.slice(3)).toEqual(FACES);
});
it('asks who this is on every page, and home’s first reads for somebody known, as their own profile', () => {
  const home = run('/', known);
  expect(home.sent.map(([url]) => url)).toEqual(['/api/auth/me', ...FIRST_READS.home.map((path) => `/api${path.replace('{profile}', 'p')}`)]);
  expect(home.kept).toEqual(home.sent.map(([url]) => url));
  for (const [, init] of home.sent) expect({ ...init, headers: { ...init.headers } }).toEqual({ method: 'GET', credentials: 'include', headers: { Accept: 'application/json' } });
  expect(run('/week', known).sent.map(([url]) => url)).toEqual(['/api/auth/me', '/api/groups']);
  for (const [path, viewer] of [['/', null], ['/login', null], ['/login', known], ['/', JSON.stringify({ account: { onboardingCompletedAt: 'x' }, profile: { id: 'agent', type: 'agent' } })]] as const) expect(run(path, viewer).sent.map(([url]) => url), path).toEqual(['/api/auth/me']);
});
it('stands before the first stylesheet, which would hold it back', () => {
  const html = build();
  expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('<link'));
  expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('type="module"'));
});
it('the build stops if one of these pages stops being a file of its own', () => {
  const { 'assets/Home.js': _home, ...rest } = bundle;
  expect(() => build(rest)).toThrow(/Home\.tsx/);
  const { 'assets/font-files.css': _faces, ...faceless } = bundle;
  expect(() => build(faceless)).toThrow(/font-files\.css/);
  for (const file of ['src/pages/Home.tsx', 'src/pages/Week.tsx', 'src/components/onboarding/Welcome.tsx']) expect(existsSync(resolve(__dirname, '..', file))).toBe(true);
  expect(readFileSync(resolve(__dirname, '../vite.config.ts'), 'utf8')).toMatch(/pagesAhead\(\)/);
  expect(readFileSync(resolve(__dirname, '../src/lib/auth-context.tsx'), 'utf8')).toContain(`"${VIEWER_KEY}"`);
});
