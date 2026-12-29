/**
 * THE PAGE BEING OPENED IS FETCHED WITH THE SCRIPT THAT WILL ASK FOR IT.
 *
 * Home, the week and the first hello are files of their own, so that no page
 * pays for another. But the browser learned of them only once the first script
 * had arrived and run, which on a slow phone is one more trip and a wait at the
 * end of a long one. The document names them now: a line of script, small
 * enough to stand in the page, looks at the address and at whether this device
 * already knows somebody, and asks for that one page's files. Nobody else pays:
 * an address with no page here, or the door, asks for nothing.
 *
 * It only fetches. Whether anything is shown is still the guard's to say.
 */
import type { Plugin } from 'vite';

/** Where the device keeps who was here (`lib/auth-context.tsx`). */
export const VIEWER_KEY = 'waka.auth.viewer';
/** Files of the document still on their way when the page's own are asked for. */
const LAST_FEW = 4;
/** The sheet that names the typeface's files (`main.tsx` asks for it after the page). */
const FACES = 'font-files.css';
const PAGES = { home: 'src/pages/Home.tsx', week: 'src/pages/Week.tsx', hello: 'src/components/onboarding/Welcome.tsx' } as const;

interface Chunk { type: 'chunk'; fileName: string; isEntry: boolean; facadeModuleId: string | null; imports: string[]; viteMetadata?: { importedCss?: Set<string> } }

/** What each page reads first, in the very words its client asks in
    (`test/asked-ahead.test.ts` holds the two together): `lib/home-ahead.ts` for
    home. Who this is goes with every page. Taken by `lib/api/asked-ahead.ts`. */
export const FIRST_READS = {
  home: ['/top-of-mind?profile={profile}', '/inspirations?profile={profile}&includeCategories=true&limit=50', '/signals?profile={profile}&limit=200&include=inspirations'],
  week: ['/groups'],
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

export function pagesAhead(): Plugin {
  let api = '/api';
  return {
    name: 'waka-pages-ahead', apply: 'build', enforce: 'post',
    configResolved(config) { api = `${String(config.env.VITE_API_URL ?? '').replace(/\/$/, '')}/api`; },
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle) return html;
        const chunks = Object.values(bundle).filter((one) => one.type === 'chunk') as unknown as Chunk[];
        const files = Object.fromEntries(Object.entries(PAGES).map(([page, source]) => {
          const chunk = chunks.find((one) => one.facadeModuleId?.endsWith(source));
          if (!chunk) throw new Error(`pages-ahead: ${source} is not a file of its own any more`);
          return [page, filesOf(chunk, bundle, html).map((file) => `/${file}`)];
        }));
        /* THE FACE COMES AFTER THE PAGE. The slices the document names, and the
           sheet that says what they are, are asked for once the page's files are
           here: beside them they took the line for half a second, and a word can
           be read in the device's own face until then. */
        const faces: string[] = []; // addresses as they stand in the document, some still for the bundler to fill in
        const slim = html.replace(/[ \t]*<link\b[^>]*\bas="font"[^>]*>\n?/g, (link) => { faces.push(/\bhref="([^"]+)"/.exec(link)![1]!); return ''; });
        const sheet = Object.values(bundle).find((one) => one.type === 'asset' && one.names.includes(FACES));
        if (!sheet) throw new Error(`pages-ahead: ${FACES} is not a file of its own any more`);
        faces.unshift(`/${sheet.fileName}`);
        /* Not with the very first files but as they end: all at once, the page's
           own code held back the first thing drawn by half a second on a slow
           phone. When only the last few are still coming, it is asked for, and
           follows them with no trip between. */
        const wait = Math.max(0, (slim.match(/<link\b[^>]*\brel="(?:modulepreload|preload|stylesheet)"/g) ?? []).length - LAST_FEW);
        const script = `(function(f,w,g,q,b){var n='',d=0;try{var p=location.pathname,v=JSON.parse(localStorage.getItem(${JSON.stringify(VIEWER_KEY)})||'null'),k=!!(v&&v.account&&v.account.onboardingCompletedAt);n=k?(p==='/'?'home':p==='/week'?'week':''):!v&&(p==='/'||p==='/onboarding')?'hello':'';var o=v&&v.profile&&v.profile.type==='human'&&encodeURIComponent(v.profile.id),s={};window.__wakaAsked={at:performance.now(),sent:s};(['/auth/me'].concat((o&&q[n]||[]).map(function(u){return u.replace('{profile}',o)}))).forEach(function(u){(s[b+u]=fetch(b+u,{method:'GET',credentials:'include',headers:{Accept:'application/json'}})).catch(function(){})})}catch(e){}function ask(a,then){var c=a.length;if(!c)then();a.forEach(function(x){var l=document.createElement('link'),t=/\\.css$/.test(x)?'style':/\\.woff2$/.test(x)?'font':'';l.rel=t?'preload':'modulepreload';if(t)l.as=t;l.crossOrigin='';l.fetchPriority='low';l.onload=l.onerror=function(){if(!--c)then()};l.href=x;document.head.appendChild(l)})}function go(){ask(f[n]||[],function(){ask(g,function(){})})}function on(e){if(e.target.tagName==='LINK'&&++d>=w){document.removeEventListener('load',on,true);document.removeEventListener('error',on,true);go()}}if(w){document.addEventListener('load',on,true);document.addEventListener('error',on,true)}else go()})(${JSON.stringify(files)},${wait},${JSON.stringify(faces)},${JSON.stringify(FIRST_READS)},${JSON.stringify(api)})`;
        /* Before any stylesheet: a script after one waits for it to arrive. */
        const at = slim.search(/<link\b|<script\b/);
        return `${slim.slice(0, at)}<script>${script}</script>\n    ${slim.slice(at)}`;
      },
    },
  };
}
