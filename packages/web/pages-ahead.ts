/**
 * THE PAGE BEING OPENED IS FETCHED WITH THE SCRIPT THAT WILL ASK FOR IT.
 *
 * Home, the week and the first hello are files of their own, so that no page
 * pays for another. But the browser learned of them only once the first script
 * had arrived and run, which on a slow phone is one more trip and a wait at the
 * end of a long one. The document names them now: a line of script, small
 * enough to stand in the page, looks at the address and at whether this device
 * already knows somebody, and asks for that one page's files (an invitation's for
 * anybody, 2026-12-30). Nobody else pays:
 * an address with no page here, or the door, asks for nothing.
 *
 * It only fetches. Whether anything is shown is still the guard's to say.
 *
 * THE APP ITSELF IS ONE OF THE PAGES (2026-12-29). A newcomer waited for all of it,
 * nine seconds on a hall's line, to be able to press the hello. The document no
 * longer names the app's files: this line of script asks for them, in the same
 * trip as before, for everybody but somebody nobody has ever signed in as here.
 * They are sent the hello alone (`src/first-hello.tsx`), and it brings the app.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import type { Plugin } from 'vite';

import { helloOnly } from './hello-only';

/** Where the device keeps who was here (`lib/auth-context.tsx`). */
export const VIEWER_KEY = 'waka.auth.viewer';
/** The language chosen on this device (`lib/i18n`). */
export const LOCALE_KEY = 'waka.ui.locale';
/** Whether anybody ever signed in here (`lib/auth-context.tsx`), and a sign-in window on its way back (`lib/auth-popup.ts`). */
export const SEEN_KEY = 'waka.auth.seenHere', POPUP_KEY = 'waka.auth.popup';
/**
 * WHAT THE HELLO MAY WEIGH, in bytes on the line: the document, the script, the
 * sheet and the letters, all that is waited for before it can be pressed. It was
 * 369 KB, the app's; on 400 kbit/s every ten more are a fifth of a second. The
 * build stops above this. Something the hello does not show belongs after it.
 */
export const HELLO_BUDGET = 97_000;
/** Files of the document still on their way when the page's own are asked for. */
const LAST_FEW = 4;
/** The sheet that names the typeface's files (`main.tsx` asks for it after the page). */
const FACES = 'font-files.css';
/** The hello's letters (`styles/first-face.css`). */
const LETTERS = 'first-face.woff2';
const PAGES = { app: 'src/main.tsx', home: 'src/pages/Home.tsx', week: 'src/pages/Week.tsx', welcome: 'src/components/onboarding/Welcome.tsx', join: 'src/pages/JoinCohort.tsx', hello: 'src/first-hello.tsx' } as const;

interface Asset { type: 'asset'; fileName: string; names: string[]; source: string | Uint8Array }
interface Chunk { type: 'chunk'; fileName: string; moduleIds?: string[]; code: string; isEntry: boolean; facadeModuleId: string | null; imports: string[]; viteMetadata?: { importedCss?: Set<string> } }

/** What each page reads first, in the very words its client asks in
    (`test/asked-ahead.test.ts` holds the two together): `lib/home-ahead.ts` for
    home. Who this is goes with every page. Taken by `lib/api/asked-ahead.ts`. */
export const FIRST_READS = {
  home: ['/top-of-mind?profile={profile}', '/inspirations?profile={profile}&includeCategories=true&limit=50', '/signals?profile={profile}&limit=200&include=inspirations'],
  week: ['/groups'],
  /* an invitation, whoever opens it: most have never been here, on a hall's line */
  join: ['/groups/join/{code}?locale={locale}'],
} as const;

/** Everything a page's file needs that the document does not already name. */
function filesOf(chunk: Chunk, all: Record<string, unknown>, named: string): string[] {
  const files = new Set<string>(), seen = new Set<string>();
  const add = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    const one = all[name] as Chunk | undefined;
    if (one?.type !== 'chunk') return;
    if (!one.isEntry) files.add(one.fileName);
    for (const css of one.viteMetadata?.importedCss ?? []) files.add(css);
    one.imports.forEach(add);
  };
  add(chunk.fileName);
  return [...files].filter((file) => !named.includes(file));
}

/** What it is on the line: text as the edge packs it, a font as it is. */
const onTheLine = (name: string, body: string | Uint8Array): number => (/\.woff2$/.test(name) ? Buffer.from(body as Uint8Array).length
  : brotliCompressSync(typeof body === 'string' ? Buffer.from(body) : body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length);

/**
 * WHAT A RELEASE DOES NOT CHANGE KEEPS ITS NAME, so a phone that has it asks for
 * nothing. `loads` is the build's own helper for a file fetched later: it stood in
 * the document's first file, beside the list of every name, so any change at all
 * renamed most of the app, and home was two seconds later after each release.
 */
export const STEADY = [
  /* with it what the document's first file needs of the app, or the rest would name that file */
  { name: 'loads', test: /vite\/preload-helper|src[\\/]lib[\\/]dress\.ts/, priority: 4 },
  { name: 'react', test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/, priority: 3 },
  { name: 'router', test: /node_modules[\\/]react-router/, priority: 2 },
  { name: 'words-en', test: /i18n[\\/]messages[\\/]en-US\.json/, priority: 1 },
  { name: 'words-ko', test: /i18n[\\/]messages[\\/]ko-KR\.json/, priority: 1 },
];

export function pagesAhead(budget = HELLO_BUDGET): Plugin {
  let api = '/api', hellos = { name: '', content: '' }, cuts: Array<{ name: string; content: string }> = [];
  return {
    name: 'waka-pages-ahead', apply: 'build', enforce: 'post',
    /* The words as they are: each one named for import by itself made a language half as big again. */
    config: () => ({ json: { namedExports: false }, build: { rolldownOptions: { output: { codeSplitting: { groups: STEADY } } } } }),
    configResolved(config) { api = `${String(config.env.VITE_API_URL ?? '').replace(/\/$/, '')}/api`; },
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle) return html;
        const chunks = Object.values(bundle).filter((one) => one.type === 'chunk') as unknown as Chunk[];
        const assets = Object.values(bundle).filter((one) => one.type === 'asset') as unknown as Asset[];
        const files: Record<string, string[]> = Object.fromEntries(Object.entries(PAGES).map(([page, source]) => {
          const chunk = chunks.find((one) => one.facadeModuleId?.endsWith(source));
          if (!chunk) throw new Error(`pages-ahead: ${source} is not a file of its own any more`);
          return [page, filesOf(chunk, bundle, html).map((file) => `/${file}`)];
        }));
        /* The language this device reads (`readStoredLocale`), and not the other (`lib/i18n/words.ts`). */
        const words = Object.fromEntries((['en-US', 'ko-KR'] as const).map((locale) => {
          const chunk = chunks.find((one) => one.moduleIds?.some((id) => id.endsWith(`messages/${locale}.json`)));
          if (!chunk || files.app!.includes(`/${chunk.fileName}`)) throw new Error(`pages-ahead: the words of ${locale} are not a file of their own any more`);
          return [locale, `/${chunk.fileName}`];
        }));
        /* A page asks for what the app has not. */
        for (const page of ['home', 'week', 'welcome', 'join']) files[page] = files[page]!.filter((file) => !files.app!.includes(file));
        /* THE HELLO'S SHEET is cut from the app's (`hello-only.ts`), by what its own code can say.
           And THE DOOR'S, by what the app says before any page of its own file: a third of the
           whole, which comes after the page a press on the hello opens (`src/lib/dress.ts`), and
           after an invitation opened by somebody nobody has signed in as here (`src/start.ts`). */
        const text = (file: string) => { const one = bundle[file.slice(1)] as unknown as Chunk | Asset; return one.type === 'chunk' ? one.code : one.source; };
        const js = (file: string) => /\.js$/.test(file), whole = files.app!.filter((file) => /\.css$/.test(file)).map((file) => String(text(file)));
        const cut = (name: string, by: string[]) => {
          const said = by.filter(js).map(text).join('\n'), content = whole.map((sheet) => helloOnly(sheet, said)).join('\n');
          return { name: `/assets/${name}-${createHash('sha256').update(content).digest('hex').slice(0, 8)}.css`, content };
        };
        hellos = cut('hello', files.hello!);
        const door = cut('door', [...files.hello!, ...files.app!, ...files.welcome!, ...files.join!]);
        cuts = [hellos, door];
        files.next = [...new Set([...files.app!, ...files.welcome!].filter(js))].filter((file) => !files.hello!.includes(file));
        const letters = assets.find((one) => one.names.includes(LETTERS));
        if (!letters) throw new Error(`pages-ahead: ${LETTERS} is not a file of its own any more`);
        files.hello!.push(`/${letters.fileName}`);
        /* THE FACE COMES AFTER THE PAGE. The slices the document names, and the
           sheet that says what they are, are asked for once the page's files are
           here: beside them they took the line for half a second, and a word can
           be read in the device's own face until then. Because the bootstrap
           script is emitted outside index.html (CSP `script-src 'self'`), Vite's
           post-HTML asset-placeholder pass does not run on it; resolve any
           `__VITE_ASSET__<ref>__` hrefs here via Rolldown's `getFileName`. */
        const getFileName = (this as { getFileName?: (ref: string) => string } | undefined)?.getFileName;
        const resolveAsset = (href: string): string => {
          const match = /^__VITE_ASSET__([\w$]+?)__$/.exec(href);
          if (!match) return href;
          const ref = match[1]!;
          if (typeof getFileName === 'function') {
            try { return `/${getFileName.call(this, ref).replace(/^\/+/, '')}`; } catch {
              const stripped = ref.replace(/_[a-f\d]{24}$/, '');
              if (stripped !== ref) return `/${getFileName.call(this, stripped).replace(/^\/+/, '')}`;
            }
          }
          throw new Error(`pages-ahead: unresolved asset placeholder ${href}`);
        };
        const faces: string[] = [];
        /* The document's notes are for whoever changes it: a newcomer's phone was sent them all. */
        const slim = html.replace(/[ \t]*<!--[\s\S]*?-->\n?/g, '').replace(/[ \t]*<link\b[^>]*\bas="font"[^>]*>\n?/g, (link) => { faces.push(resolveAsset(/\bhref="([^"]+)"/.exec(link)![1]!)); return ''; });
        const sheet = Object.values(bundle).find((one) => one.type === 'asset' && one.names.includes(FACES));
        if (!sheet) throw new Error(`pages-ahead: ${FACES} is not a file of its own any more`);
        faces.unshift(`/${sheet.fileName}`);
        /* Not with the very first files but as they end: all at once, the page's
           own code held back the first thing drawn by half a second on a slow
           phone. When only the last few are still coming, it is asked for, and
           follows them with no trip between. */
        const wait = Math.max(0, (slim.match(/<link\b[^>]*\brel="(?:modulepreload|preload|stylesheet)"/g) ?? []).length + files.app!.length + 1 - LAST_FEW);
        const script = `(function(f,w,g,q,b,c,t,e){var n='',d=0,h=false,u='en-US';try{var m=localStorage.getItem(${JSON.stringify(LOCALE_KEY)});u=t[m]?m:((navigator.languages||[]).concat(navigator.language).map(function(a){return {ko:'ko-KR',en:'en-US'}[String(a).split('-')[0].toLowerCase()]}).filter(Boolean)[0]||u)}catch(e){}try{var p=location.pathname,v=JSON.parse(localStorage.getItem(${JSON.stringify(VIEWER_KEY)})||'null'),k=!!(v&&v.account&&v.account.onboardingCompletedAt),r=!v&&(p==='/'||p==='/onboarding');var j=/^\\/join\\/([A-Za-z0-9]+)\\/?$/.exec(p),n=j?'join':k?(p==='/'?'home':p==='/week'?'week':''):r?'welcome':'';h=r&&!location.search&&!location.hash&&!localStorage.getItem(${JSON.stringify(SEEN_KEY)})&&!sessionStorage.getItem(${JSON.stringify(POPUP_KEY)});var o=v&&v.profile&&v.profile.type==='human'&&encodeURIComponent(v.profile.id),s={};window.__wakaAsked={at:performance.now(),sent:s};(['/auth/me'].concat(((o||j)&&q[n]||[]).map(function(x){return x.replace('{profile}',o).replace('{code}',j&&j[1]).replace('{locale}',u)}))).forEach(function(u){(s[b+u]=fetch(b+u,{method:'GET',credentials:'include',headers:{Accept:'application/json'}})).catch(function(){})})}catch(e){}function none(){}function link(x,rel,as,low,then){var l=document.createElement('link');l.rel=rel;if(as)l.as=as;l.crossOrigin='';if(low)l.fetchPriority='low';l.onload=function(){then(true)};l.onerror=function(){then(false)};l.href=x;document.head.appendChild(l)}function ask(a,then,now){var c=a.length;if(!c)then();a.forEach(function(x){var t=/\\.css$/.test(x)?'style':/\\.woff2$/.test(x)?'font':'';link(x,t?'preload':'modulepreload',t,!now,function(){if(!--c)then()})})}function faces(){ask(g,none)}if(h){window.__wakaHello={dressed:new Promise(function(y){link(c,'stylesheet','',false,y)}),faces:faces,sheets:f.app.filter(function(x){return /\\.css$/.test(x)}),door:e,ahead:function(){ask(f.next.concat(t[u]),none)}};ask(f.hello,none,true);return}var a=f.app;if(j&&!v){window.__wakaInvited={sheets:f.app.filter(function(x){return /\\.css$/.test(x)}),door:e,faces:faces};a=f.app.filter(function(x){return !/\\.css$/.test(x)}).concat(e)}function go(){ask(f[n]||[],window.__wakaInvited?none:faces)}function on(e){if(e.target.tagName==='LINK'&&++d>=w){document.removeEventListener('load',on,true);document.removeEventListener('error',on,true);go()}}if(w){document.addEventListener('load',on,true);document.addEventListener('error',on,true)}ask(a.concat(t[u]),none,true);if(!w)go()})(${JSON.stringify(files)},${wait},${JSON.stringify(faces)},${JSON.stringify(FIRST_READS)},${JSON.stringify(api)},${JSON.stringify(hellos.name)},${JSON.stringify(words)},${JSON.stringify(door.name)})`;
        if (/__VITE_ASSET__/.test(script)) throw new Error('pages-ahead: unresolved __VITE_ASSET__ placeholder in external bootstrap script');
        /* Emit as a content-hashed external same-origin script instead of an
           inline <script> so CloudFront's strict `script-src 'self'` CSP
           allows it without 'unsafe-inline' (security review, 2027-01-02). */
        const boot = {
          name: `/assets/pages-ahead-${createHash('sha256').update(script).digest('hex').slice(0, 8)}.js`,
          content: script,
        };
        cuts.push(boot);
        /* Before any stylesheet: a script after one waits for it to arrive. */
        const at = slim.search(/<link\b|<script\b/);
        const page = `${slim.slice(0, at)}<script src="${boot.name}"></script>\n    ${slim.slice(at)}`;
        const named = [...slim.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((one) => one[1]!);
        const weights = [['the document', onTheLine('.html', page)], [boot.name, onTheLine('.js', boot.content)], [hellos.name, onTheLine('.css', hellos.content)], ...[...new Set([...named, ...files.hello!])].map((file) => [file, onTheLine(file, text(file))])] as Array<[string, number]>;
        const weight = weights.reduce((sum, [, one]) => sum + one, 0);
        if (weight > budget) throw new Error(`pages-ahead: the hello weighs ${weight} bytes and may weigh ${budget} (HELLO_BUDGET). Heaviest first:\n${weights.sort((a, b) => b[1] - a[1]).map(([file, one]) => `  ${one} ${file}`).join('\n')}`);
        return page;
      },
    },
    writeBundle(options) {
      for (const one of cuts) {
        const file = resolve(options.dir ?? 'dist', `.${one.name}`);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, one.content);
      }
    },
  };
}
