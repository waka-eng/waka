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
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { REST_BLEED } from '../src/character/raster';
import { CREATURE_PRESENT } from '../src/character/sizes';
import { FIRST_READS, HELLO_BUDGET, LOCALE_KEY, pagesAhead, POPUP_KEY, SEEN_KEY, STEADY, VIEWER_KEY } from '../pages-ahead';

const chunk = (fileName: string, facadeModuleId: string | null, imports: string[] = [], css: string[] = [], isEntry = false) =>
  ({ type: 'chunk', fileName, isEntry, facadeModuleId, imports, code: `/* ${fileName} */ "onb"`, viteMetadata: { importedCss: new Set(css) } });
const bundle = Object.fromEntries([
  chunk('assets/index.js', '/x/index.html', ['assets/shared.js'], [], true),
  chunk('assets/main.js', '/x/src/main.tsx', ['assets/shared.js', 'assets/react.js'], ['assets/main.css']),
  chunk('assets/react.js', null),
  { ...chunk('assets/words-en.js', null), moduleIds: ['/x/src/lib/i18n/messages/en-US.json'] },
  { ...chunk('assets/words-ko.js', null), moduleIds: ['/x/src/lib/i18n/messages/ko-KR.json'] },
  chunk('assets/first-hello.js', '/x/src/first-hello.tsx', ['assets/shared.js', 'assets/react.js'], ['assets/first.css']),
  { type: 'asset', fileName: 'assets/main.css', names: ['main.css'], source: '@layer base,parts;.onb{color:red}.later{color:blue}' },
  { type: 'asset', fileName: 'assets/first.css', names: ['first.css'], source: '@font-face{font-family:x}' },
  { type: 'asset', fileName: 'assets/first-face.woff2', names: ['first-face.woff2'], source: new Uint8Array(40) },
  chunk('assets/shared.js', null),
  ...['one', 'two', 'three', 'four'].map((name) => chunk(`assets/${name}.js`, null)),
  chunk('assets/Home.js', '/x/src/pages/Home.tsx', ['assets/main.js', 'assets/shared.js', 'assets/both.js'], ['assets/Home.css']),
  chunk('assets/Week.js', '/x/src/pages/Week.tsx', ['assets/both.js']),
  chunk('assets/Welcome.js', '/x/src/components/onboarding/Welcome.tsx', ['assets/main.js']),
  chunk('assets/JoinCohort.js', '/x/src/pages/JoinCohort.tsx', ['assets/main.js']),
  chunk('assets/both.js', null),
  { type: 'asset', fileName: 'assets/font-files.css', names: ['font-files.css'] },
].map((one) => [one.fileName, one]));
const page = '<html><head><meta charset="utf-8"><script type="module" src="/assets/index.js"></script><link rel="modulepreload" href="/assets/shared.js"><link rel="modulepreload" href="/assets/one.js"><link rel="modulepreload" href="/assets/two.js"><link rel="modulepreload" href="/assets/three.js"><link rel="modulepreload" href="/assets/four.js"><link rel="preload" as="font" href="/a.woff2"><link rel="preload" as="font" href="/b.woff2"><link rel="preload" as="font" href="/c.woff2"><link rel="preload" as="font" href="/d.woff2"><link rel="stylesheet" href="/assets/index.css"></head><body></body></html>';
const buildWithScript = (all: object = bundle, budget?: number) => {
  const plugin = pagesAhead(budget);
  const html = (plugin.transformIndexHtml as unknown as { handler: (html: string, ctx: { bundle: object }) => string }).handler(page, { bundle: all });
  const src = /<script src="(\/assets\/pages-ahead-[0-9a-f]{8}\.js)"><\/script>/.exec(html)?.[1];
  let script = '';
  if (src) {
    const dir = mkdtempSync(resolve(tmpdir(), 'waka-pages-ahead-'));
    try {
      (plugin.writeBundle as unknown as (options: { dir: string }) => void)({ dir });
      script = readFileSync(resolve(dir, `.${src}`), 'utf8');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  return { html, src, script };
};
const build = (all: object = bundle, budget?: number) => buildWithScript(all, budget).html;
const known = JSON.stringify({ account: { id: 'a', onboardingCompletedAt: '2026-12-01' }, profile: { id: 'p', type: 'human' } });
const FACES = ['preload /assets/font-files.css', 'preload /a', 'preload /b', 'preload /c', 'preload /d'].map((one) => one.replace(/\/([abcd])$/, '/$1.woff2'));
/** The app itself, asked for at once by everybody but a newcomer (`shared.js` the document asks for itself). */
const APP = ['modulepreload /assets/main.js', 'preload /assets/main.css', 'modulepreload /assets/react.js'];
const WORDS = { en: 'modulepreload /assets/words-en.js', ko: 'modulepreload /assets/words-ko.js' };
/** The document's six links and the app's four, one language among them. */
const ALL = 10;
type Link = { rel: string; href: string; onload?: () => void; onerror?: () => void };
/** What the script asks for: the links it writes, and the reads it sends. `arrive`: how many of those links' files came, in order. */
const run = (pathname: string, viewer: string | null, landed = ALL, arrive = 0, { url = {}, held = {}, languages = ['en-US'] }: { url?: { search?: string; hash?: string }; held?: Record<string, string>; languages?: string[] } = {}) => {
  const { script } = buildWithScript(), links: Link[] = [], sent: Array<[string, RequestInit]> = [], heard = new Set<(event: object) => void>(), view: { __wakaInvited?: { sheets: string[]; door: string; faces: () => void }; __wakaAsked?: { sent: Record<string, unknown> }; __wakaHello?: { dressed: Promise<boolean>; faces: () => void } } = {};
  runInNewContext(script, { window: view, navigator: { languages, language: languages[0] }, performance: { now: () => 7 }, fetch: (url: string, init: RequestInit) => { sent.push([url, init]); return Promise.reject(new Error('offline')); }, location: { pathname, search: '', hash: '', ...url }, localStorage: { getItem: (key: string) => (key === VIEWER_KEY ? viewer : held[key] ?? null) }, sessionStorage: { getItem: (key: string) => held[key] ?? null },
    document: { addEventListener: (_name: string, hear: () => void) => heard.add(hear), removeEventListener: (_name: string, hear: () => void) => heard.delete(hear), createElement: () => ({}), head: { appendChild: (link: never) => links.push(link) } }, JSON });
  for (let at = 0; at < landed; at++) for (const hear of [...heard]) hear({ target: { tagName: 'LINK' } });
  const app = view.__wakaHello ? 0 : APP.length + 1;
  for (let at = 0; at < arrive; at++) (at % 2 ? links[app + at]!.onerror : links[app + at]!.onload)!();
  if (!view.__wakaHello && !view.__wakaInvited) expect(links.slice(0, app - 1).map((link) => `${link.rel} ${link.href}`)).toEqual(APP);
  return { view, all: links, words: view.__wakaHello ? null : `${links[app - 1]!.rel} ${links[app - 1]!.href}`, links: links.slice(app).map((link) => `${link.rel} ${link.href}`), sent, kept: Object.keys(view.__wakaAsked?.sent ?? {}) };
};
const asked = (pathname: string, viewer: string | null, landed = ALL) => run(pathname, viewer, landed).links;
/** Somebody has signed in here before, and nobody is known now. */
const signedOut = (pathname: string) => run(pathname, null, ALL, 0, { held: { [SEEN_KEY]: '1' } }).links;

it('names home’s files, once each, for somebody this device knows', () => {
  expect(asked('/', known)).toEqual(['modulepreload /assets/Home.js', 'preload /assets/Home.css', 'modulepreload /assets/both.js']);
});
it('names only the page being opened', () => {
  expect(asked('/week', known)).toEqual(['modulepreload /assets/Week.js', 'modulepreload /assets/both.js']);
  expect(signedOut('/')).toEqual(['modulepreload /assets/Welcome.js']);
  for (const [path, viewer] of [['/login', null], ['/login', known], ['/week', null], ['/principles', null]] as const) expect(asked(path, viewer), path).toEqual(FACES);
});
it('an invitation’s page and words leave with the document, whoever opens it', () => {
  for (const viewer of [null, known]) {
    const { links, sent, view } = run('/join/AB12', viewer, ALL, 0, { languages: ['ko-KR'] });
    expect(links).toEqual(['modulepreload /assets/JoinCohort.js']);
    expect(sent.map(([url]) => url)).toEqual(['/api/auth/me', '/api/groups/join/AB12?locale=ko-KR']);
    expect(view.__wakaHello).toBeUndefined();
  }
  /* Nobody known here: the rules it can meet, and the whole sheet named for later. Known: the app as it always comes. */
  const newcomer = run('/join/AB12', null, 0), door = newcomer.view.__wakaInvited!.door;
  expect(door).toMatch(/^\/assets\/door-[0-9a-f]{8}\.css$/);
  expect(newcomer.view.__wakaInvited!.sheets).toEqual(['/assets/main.css']);
  const asks = newcomer.all.map((link) => link.href);
  expect(asks).toContain(door); expect(asks).not.toContain('/assets/main.css');
  /* The typeface waits until the invitation can be pressed, and then comes at once. */
  const all = run('/join/AB12', null, ALL, 1);
  expect(all.links).toEqual(['modulepreload /assets/JoinCohort.js']);
  all.view.__wakaInvited!.faces();
  expect(all.all.slice(-FACES.length).map((link) => `${link.rel} ${link.href}`)).toEqual(FACES);
  expect(run('/join/AB12', known).view.__wakaInvited).toBeUndefined();
  /* The same address with a slash after it is the same invitation. */
  const slashed = run('/join/AB12/', null);
  expect(slashed.view.__wakaInvited!.door).toBe(door);
  expect(slashed.sent.map(([url]) => url)).toEqual(['/api/auth/me', '/api/groups/join/AB12?locale=en-US']);
  expect(run('/join/', null).sent.map(([url]) => url)).toEqual(['/api/auth/me']);
});
it('a slow line has the three lights until the app is drawn, where the waiting screen has them', () => {
  const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8'), body = CREATURE_PRESENT + Math.ceil(CREATURE_PRESENT * REST_BLEED) * 2;
  expect(html).toMatch(/<div id="root"><style>[\s\S]*class="on-its-way" aria-hidden="true"><i><\/i><i><\/i><i><\/i><\/div><\/div>/);
  expect(html).toContain(`top: calc(50% + ${body / 2 + 40}px)`);
});
it('asks for nothing when what the device holds cannot be read, or nobody finished signing up', () => {
  expect(asked('/', '{')).toEqual(FACES);
  expect(asked('/', JSON.stringify({ account: { id: 'a', onboardingCompletedAt: null } }))).toEqual(FACES);
});
it('asks as the document’s own last files land, not among the first and not after them', () => {
  /* six files named here (the typeface's are not among them) and the app's four, the last four still on their way at the sixth */
  expect(asked('/', known, 5)).toEqual([]);
  expect(asked('/', known, 6)).toHaveLength(3);
  expect(asked('/', known, ALL)).toHaveLength(3); // once
});
it('brings the typeface after the page it dresses, whether or not each of the page’s files came', () => {
  expect(build()).not.toMatch(/<link[^>]*as="font"/); // not among the document's own first files
  expect(run('/', known, ALL, 2).links).toHaveLength(3);
  expect(run('/', known, ALL, 3).links.slice(3)).toEqual(FACES);
});
it('asks who this is on every page, and home’s first reads for somebody known, as their own profile', () => {
  const home = run('/', known);
  expect(home.sent.map(([url]) => url)).toEqual(['/api/auth/me', ...FIRST_READS.home.map((path) => `/api${path.replace('{profile}', 'p')}`)]);
  expect(home.kept).toEqual(home.sent.map(([url]) => url));
  for (const [, init] of home.sent) expect({ ...init, headers: { ...init.headers } }).toEqual({ method: 'GET', credentials: 'include', headers: { Accept: 'application/json' } });
  expect(run('/week', known).sent.map(([url]) => url)).toEqual(['/api/auth/me', '/api/groups']);
  for (const [path, viewer] of [['/', null], ['/login', null], ['/login', known], ['/', JSON.stringify({ account: { onboardingCompletedAt: 'x' }, profile: { id: 'agent', type: 'agent' } })]] as const) expect(run(path, viewer).sent.map(([url]) => url), path).toEqual(['/api/auth/me']);
});
it('stands before the first stylesheet, which would hold it back, as a CSP-safe external script', () => {
  const { html, src, script } = buildWithScript();
  expect(src).toMatch(/^\/assets\/pages-ahead-[0-9a-f]{8}\.js$/);
  expect(script.length).toBeGreaterThan(100);
  const inlineBodies = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]!.trim());
  expect(inlineBodies.every((body) => body === '')).toBe(true);
  const bootAt = html.indexOf(`<script src="${src}"></script>`);
  expect(bootAt).toBeGreaterThanOrEqual(0);
  expect(bootAt).toBeLessThan(html.indexOf('<link'));
  expect(bootAt).toBeLessThan(html.indexOf('type="module"'));
});
it('sends nobody the notes written for whoever changes the document', () => {
  const noted = page.replace('<head>', '<head>\n  <!-- why the icon\n is one -->\n  ').replace('</body>', '<!-- and this --></body>');
  const html = (pagesAhead().transformIndexHtml as unknown as { handler: (html: string, ctx: { bundle: object }) => string }).handler(noted, { bundle });
  expect(noted).toContain('<!--'); expect(html).not.toContain('<!--'); expect(html).toContain('<meta charset="utf-8">'); expect(html).toContain('rel="modulepreload"');
});
it('brings the one language this device reads', () => {
  const spoken = (languages: string[], chosen?: string) => run('/', known, ALL, 0, { languages, held: chosen ? { [LOCALE_KEY]: chosen } : {} }).words;
  expect(spoken(['ko-KR', 'en-US'])).toBe(WORDS.ko);
  expect(spoken(['fr-FR', 'en-GB', 'ko'])).toBe(WORDS.en);
  expect(spoken(['fr-FR'])).toBe(WORDS.en);
  expect(spoken(['en-US'], 'ko-KR')).toBe(WORDS.ko);
  expect(spoken(['ko-KR'], 'xx')).toBe(WORDS.ko);
  expect(readFileSync(resolve(__dirname, '../src/lib/i18n/index.ts'), 'utf8')).toContain(`"${LOCALE_KEY}"`);
  const { 'assets/words-ko.js': _ko, ...mute } = bundle;
  expect(() => build(mute)).toThrow(/words of ko-KR/);
});
it('sends a newcomer the hello alone, and the typeface only when it is asked for', async () => {
  const HELLO = [/^stylesheet \/assets\/hello-[0-9a-f]{8}\.css$/, 'modulepreload /assets/first-hello.js', 'preload /assets/first.css', 'modulepreload /assets/react.js', 'preload /assets/first-face.woff2'];
  for (const path of ['/', '/onboarding']) {
    const { links, view, all, sent } = run(path, null, 0);
    expect(links).toHaveLength(HELLO.length);
    HELLO.forEach((one, at) => (typeof one === 'string' ? expect(links[at]).toBe(one) : expect(links[at]).toMatch(one)));
    expect(sent.map(([url]) => url)).toEqual(['/api/auth/me']);
    all[0]!.onerror!();
    expect(await view.__wakaHello!.dressed).toBe(false);
    expect(view.__wakaHello!.sheets).toEqual(['/assets/main.css']);
    expect(view.__wakaHello!.door).toMatch(/^\/assets\/door-[0-9a-f]{8}\.css$/);
    view.__wakaHello!.faces();
    expect(all.slice(HELLO.length).map((link) => `${link.rel} ${link.href}`)).toEqual(FACES);
  }
});
it('is the hello for nobody who was here before, is on their way back, or came for something', () => {
  for (const [path, viewer, more] of [
    ['/', known, {}], ['/', '{', {}], ['/login', null, {}], ['/week', null, {}],
    ['/', null, { held: { [SEEN_KEY]: '1' } }], ['/onboarding', null, { held: { [POPUP_KEY]: 'x' } }],
    ['/', null, { url: { search: '?error=x' } }], ['/onboarding', null, { url: { hash: '#a' } }],
  ] as const) expect(run(path, viewer, ALL, 0, more).view.__wakaHello, JSON.stringify([path, viewer, more])).toBeUndefined();
  expect(readFileSync(resolve(__dirname, '../src/lib/auth-popup.ts'), 'utf8')).toContain(`'${POPUP_KEY}'`);
  expect(readFileSync(resolve(__dirname, '../src/lib/auth-context.tsx'), 'utf8')).toContain(`"${SEEN_KEY}"`);
});
it('the build stops when the hello has grown, and says what is heaviest', () => {
  expect(() => build(bundle, 100)).toThrow(/the hello weighs \d+ bytes and may weigh 100[\s\S]*the document/);
  expect(() => build()).not.toThrow();
  expect(HELLO_BUDGET).toBeLessThanOrEqual(97_000);
});
it('what a release does not change is in files of its own, and the hello’s few words are not among them', () => {
  const at = (id: string) => STEADY.filter((one) => one.test.test(id)).sort((a, b) => b.priority - a.priority)[0]?.name;
  expect(at('\0vite/preload-helper.js')).toBe('loads');
  expect(at('/x/src/lib/dress.ts')).toBe('loads');
  expect(at('/x/node_modules/.pnpm/react-dom@18/node_modules/react-dom/client.js')).toBe('react');
  expect(at('/x/node_modules/react-router-dom/index.js')).toBe('router');
  expect(at('/x/src/lib/i18n/messages/ko-KR.json')).toBe('words-ko');
  expect(at('/x/src/lib/i18n/messages/en-US.json')).toBe('words-en');
  for (const own of ['/x/src/lib/i18n/messages/hello.json', '/x/src/main.tsx']) expect(at(own), own).toBeUndefined();
  expect((pagesAhead().config as unknown as () => object)()).toMatchObject({ build: { rolldownOptions: { output: { codeSplitting: { groups: STEADY } } } } });
});
it('the build stops if one of these pages stops being a file of its own', () => {
  const { 'assets/Home.js': _home, ...rest } = bundle;
  expect(() => build(rest)).toThrow(/Home\.tsx/);
  const { 'assets/font-files.css': _faces, ...faceless } = bundle;
  expect(() => build(faceless)).toThrow(/font-files\.css/);
  for (const file of ['src/pages/Home.tsx', 'src/pages/Week.tsx', 'src/components/onboarding/Welcome.tsx', 'src/pages/JoinCohort.tsx', 'src/first-hello.tsx', 'src/main.tsx']) expect(existsSync(resolve(__dirname, '..', file))).toBe(true);
  expect(readFileSync(resolve(__dirname, '../vite.config.ts'), 'utf8')).toMatch(/pagesAhead\(\)/);
  expect(readFileSync(resolve(__dirname, '../src/lib/auth-context.tsx'), 'utf8')).toContain(`"${VIEWER_KEY}"`);
});
it('resolves Vite __VITE_ASSET__ font placeholders inside the external bootstrap script', () => {
  const placeholderPage = page
    .replace('/a.woff2', '__VITE_ASSET__VRAku6fjghkApIISiBWPzg__')
    .replace('/b.woff2', '__VITE_ASSET__FKNdLzKnlftW3t_gzo81yw_0123456789abcdef01234567__');
  const plugin = pagesAhead();
  const handler = (plugin.transformIndexHtml as unknown as {
    handler: (this: { getFileName?: (ref: string) => string }, html: string, ctx: { bundle: object }) => string;
  }).handler;
  const resolvedNames: Record<string, string> = {
    VRAku6fjghkApIISiBWPzg: 'assets/PretendardVariable.subset.91-Csm0YNoH.woff2',
    FKNdLzKnlftW3t_gzo81yw: 'assets/PretendardVariable.subset.90-BF7RiZjm.woff2',
  };
  const html = handler.call({
    getFileName(ref: string) {
      if (!(ref in resolvedNames)) throw new Error(`unknown ref ${ref}`);
      return resolvedNames[ref]!;
    },
  }, placeholderPage, { bundle });
  const src = /<script src="(\/assets\/pages-ahead-[0-9a-f]{8}\.js)"><\/script>/.exec(html)?.[1];
  expect(src).toBeDefined();
  const dir = mkdtempSync(resolve(tmpdir(), 'waka-pages-ahead-'));
  let script = '';
  try {
    (plugin.writeBundle as unknown as (options: { dir: string }) => void)({ dir });
    script = readFileSync(resolve(dir, `.${src}`), 'utf8');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  expect(script).not.toContain('__VITE_ASSET__');
  expect(script).toContain('/assets/PretendardVariable.subset.91-Csm0YNoH.woff2');
  expect(script).toContain('/assets/PretendardVariable.subset.90-BF7RiZjm.woff2');

  const links: Array<{ rel: string; as?: string; href: string }> = [];
  const heard = new Set<(event: object) => void>();
  runInNewContext(script, {
    window: {},
    navigator: { languages: ['en-US'], language: 'en-US' },
    performance: { now: () => 7 },
    fetch: () => Promise.reject(new Error('offline')),
    location: { pathname: '/login', search: '', hash: '' },
    localStorage: { getItem: () => null },
    sessionStorage: { getItem: () => null },
    document: {
      addEventListener: (_name: string, hear: () => void) => heard.add(hear),
      removeEventListener: (_name: string, hear: () => void) => heard.delete(hear),
      createElement: () => ({}),
      head: { appendChild: (l: never) => links.push(l) },
    },
    JSON,
  });
  for (let at = 0; at < ALL; at++) for (const hear of [...heard]) hear({ target: { tagName: 'LINK' } });
  const fontLinks = links.filter((l) => l.href.includes('PretendardVariable.subset.'));
  expect(fontLinks).toHaveLength(2);
  expect(fontLinks.map((l) => `${l.rel}:${l.as}:${l.href}`)).toEqual([
    'preload:font:/assets/PretendardVariable.subset.91-Csm0YNoH.woff2',
    'preload:font:/assets/PretendardVariable.subset.90-BF7RiZjm.woff2',
  ]);
  expect(links.some((l) => l.href.includes('__VITE_ASSET__'))).toBe(false);
  // Unresolved placeholders must fail the build loudly instead of shipping broken preloads.
  expect(() => handler.call({}, placeholderPage, { bundle })).toThrow(/unresolved asset placeholder/);
});
