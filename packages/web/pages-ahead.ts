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
const PAGES = { home: 'src/pages/Home.tsx', week: 'src/pages/Week.tsx', hello: 'src/components/onboarding/Welcome.tsx' } as const;

interface Chunk { type: 'chunk'; fileName: string; isEntry: boolean; facadeModuleId: string | null; imports: string[]; viteMetadata?: { importedCss?: Set<string> } }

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
  return {
    name: 'waka-pages-ahead', apply: 'build', enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle) return html;
        const chunks = Object.values(bundle).filter((one) => one.type === 'chunk') as unknown as Chunk[];
        const files = Object.fromEntries(Object.entries(PAGES).map(([page, source]) => {
          const chunk = chunks.find((one) => one.facadeModuleId?.endsWith(source));
          if (!chunk) throw new Error(`pages-ahead: ${source} is not a file of its own any more`);
          return [page, filesOf(chunk, bundle, html)];
        }));
        const script = `(function(f){try{var p=location.pathname,v=JSON.parse(localStorage.getItem(${JSON.stringify(VIEWER_KEY)})||'null'),k=!!(v&&v.account&&v.account.onboardingCompletedAt),n=k?(p==='/'?'home':p==='/week'?'week':''):!v&&(p==='/'||p==='/onboarding')?'hello':'';(f[n]||[]).forEach(function(x){var l=document.createElement('link'),c=/\\.css$/.test(x);l.rel=c?'preload':'modulepreload';if(c)l.as='style';l.crossOrigin='';l.fetchPriority='low';l.href='/'+x;document.head.appendChild(l)})}catch(e){}})(${JSON.stringify(files)})`;
        /* Before any stylesheet: a script after one waits for it to arrive. */
        const at = html.search(/<link\b|<script\b/);
        return `${html.slice(0, at)}<script>${script}</script>\n    ${html.slice(at)}`;
      },
    },
  };
}
